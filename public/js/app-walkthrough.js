(() => {
  const view = document.getElementById("view");
  if (!view) return;

  document.body.classList.add("catalogue-walkthrough");

  function markWalkthroughSections() {
    view.querySelectorAll("section, article").forEach((element, index) => {
      element.classList.add("catalogue-section");
      element.style.setProperty("--catalogue-index", String(index));
    });
  }

  markWalkthroughSections();

  const observer = new MutationObserver(markWalkthroughSections);
  observer.observe(view, { childList: true, subtree: true });
})();
