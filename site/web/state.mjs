// Page inputs kept in the URL hash, so a page's state can be shared as a link.
// Pages use the same names for shared inputs: N (records), tau (target recall, %),
// conf (confidence level, %) and test, the criterion chosen with the picker near the top
// of each page ("original" or "adjusted").

/** Radio buttons of the picker, which sit outside the page's form. */
function testRadios() {
  return /** @type {NodeListOf<HTMLInputElement>} */ (
    document.querySelectorAll('input[type="radio"][name="test"]')
  );
}

/**
 * The criterion chosen with the picker: "original" or "adjusted".
 * @returns {"original" | "adjusted"}
 */
export function chosenTest() {
  for (const radio of testRadios()) {
    if (radio.checked) return radio.value === "adjusted" ? "adjusted" : "original";
  }
  return "original";
}

/** Shows the elements marked with data-test for the chosen criterion and hides the others. */
function showTest() {
  const test = chosenTest();
  for (const el of document.querySelectorAll("[data-test]")) {
    /** @type {HTMLElement} */ (el).hidden = el.getAttribute("data-test") !== test;
  }
}

/**
 * Shows the elements for the chosen criterion when the picker changes, then calls `onChange`.
 * @param {() => void} [onChange]
 */
export function watchTest(onChange = () => {}) {
  for (const radio of testRadios()) {
    radio.addEventListener("change", () => {
      showTest();
      onChange();
    });
  }
}

/**
 * The non-empty inputs of a form and the picker's choice, as a URL hash.
 * @param {HTMLFormElement} form
 */
export function formHash(form) {
  const params = new URLSearchParams();
  for (const [name, value] of new FormData(form)) {
    if (typeof value === "string" && value !== "") params.set(name, value);
  }
  if (testRadios().length) params.set("test", chosenTest());
  return `#${params}`;
}

/**
 * Writes the non-empty inputs of a form and the picker's choice to the URL hash.
 * @param {HTMLFormElement} form
 */
export function writeHash(form) {
  history.replaceState(null, "", formHash(form));
}

/**
 * Resets a form and fills in the inputs named in the URL hash, and sets the picker
 * to the criterion in the hash, or to its default when the hash names none.
 * @param {HTMLFormElement} form
 */
export function readHash(form) {
  form.reset();
  const params = new URLSearchParams(location.hash.slice(1));
  for (const [name, value] of params) {
    const el = form.elements.namedItem(name);
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof RadioNodeList
    ) {
      el.value = value;
    }
  }
  const radios = [...testRadios()];
  const test = params.get("test");
  const known = radios.some((radio) => radio.value === test);
  for (const radio of radios) radio.checked = known ? radio.value === test : radio.defaultChecked;
  showTest();
}

/** Inputs that carry over between pages through the nav bar, with the picker's choice. */
const SHARED = ["N", "tau", "conf"];

/**
 * Points the links marked with data-page, in the nav bar and in the text, at their pages
 * with the shared inputs of a form in the hash, and the nav link to the current page
 * at the current URL.
 * @param {HTMLFormElement} form
 */
export function linkPages(form) {
  const params = new URLSearchParams();
  for (const name of SHARED) {
    const el = form.elements.namedItem(name);
    if (el instanceof HTMLInputElement && el.value !== "") params.set(name, el.value);
  }
  if (testRadios().length) params.set("test", chosenTest());
  const hash = params.size ? `#${params}` : "";
  for (const a of document.querySelectorAll("a[data-page]")) {
    const link = /** @type {HTMLAnchorElement} */ (a);
    link.href =
      link.getAttribute("aria-current") === "page"
        ? location.href
        : link.href.replace(/#.*$/, "") + hash;
  }
}

/** Removes the form's inputs from the URL hash, keeping the picker's choice when it is not the default. */
export function clearHash() {
  const kept = [...testRadios()].some((radio) => radio.checked && !radio.defaultChecked);
  const hash = kept ? `#${new URLSearchParams({ test: chosenTest() })}` : "";
  history.replaceState(null, "", location.pathname + location.search + hash);
}

/**
 * Makes a button copy text to the clipboard and confirm it on its label for two seconds.
 * The button holds a `span` for its label and icons marked `data-state="idle"` and `"done"`.
 * @param {HTMLButtonElement} button
 * @param {() => string} text
 */
export function copyButton(button, text) {
  const label = /** @type {HTMLSpanElement} */ (button.querySelector("span"));
  const idle = label.textContent;
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text());
      button.classList.add("done");
      label.textContent = "Copied";
    } catch {
      label.textContent = "Copying failed";
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.classList.remove("done");
      label.textContent = idle;
    }, 2000);
  });
}
