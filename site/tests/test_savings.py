from pathlib import Path

from stopping_sim import savings, sim, theory

REVIEWS = Path(__file__).parents[1] / "calibration" / "reviews.json"


def test_load_rankings_weights_each_dataset_equally():
    rocs, weights = savings.load_rankings(REVIEWS)
    assert len(rocs) == len(weights)
    assert any(isinstance(r, theory.Mixture) for r in rocs)
    assert round(sum(weights)) == 81


def test_stricter_settings_save_no_more():
    rocs = [theory.make_roc("binormal", 0.9, 0.8)]
    job = (3, 2000, 0.05, rocs, [1.0], 40)
    rows = {
        (r["test"], r["recall_target"], r["confidence"]): r
        for r in savings.simulate_cell(job)
    }
    assert len(rows) == len(sim.TESTS) * len(savings.SETTINGS)
    for test in sim.TESTS:
        base = rows[(test, 0.95, 0.95)]
        for q in ("saved_q05", "saved_q50", "saved_q95"):
            assert 0 <= base[q] <= 2000 - savings.SAMPLE
            assert rows[(test, 0.99, 0.99)][q] <= base[q] <= rows[(test, 0.9, 0.9)][q]
        assert base["saved_q05"] <= base["saved_q50"] <= base["saved_q95"]
    for tau, confidence in savings.SETTINGS:
        original = rows[("original", tau, confidence)]
        adjusted = rows[("adjusted", tau, confidence)]
        assert adjusted["saved_q50"] <= original["saved_q50"]
    assert savings.simulate_cell(job) == savings.simulate_cell(job)
