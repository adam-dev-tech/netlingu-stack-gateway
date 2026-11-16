/* Refresh control for the image verification challenge on the auth pages. */
(() => {
  const image = document.querySelector("[data-captcha-image]");
  const button = document.querySelector("[data-captcha-refresh]");
  if (!image || !button) return;

  const form = image.closest("form");
  const challengeInput = form
    ? form.querySelector('input[name="captcha_id"]')
    : null;
  const answerInput = form ? form.querySelector('input[name="captcha"]') : null;

  function setBusy(busy) {
    button.disabled = busy;
    button.classList.toggle("is-loading", busy);
    button.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function loadImage(url) {
    return new Promise((resolve) => {
      const handleLoad = () => {
        image.removeEventListener("load", handleLoad);
        image.removeEventListener("error", handleError);
        resolve(true);
      };
      const handleError = () => {
        image.removeEventListener("load", handleLoad);
        image.removeEventListener("error", handleError);
        resolve(false);
      };
      image.addEventListener("load", handleLoad);
      image.addEventListener("error", handleError);
      image.src = url;
    });
  }

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    setBusy(true);

    try {
      const response = await fetch("/auth/captcha/new", {
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("Could not create a challenge");

      const challenge = await response.json();
      if (!challenge || !challenge.id || !challenge.url) {
        throw new Error("Invalid challenge response");
      }

      const url = new URL(challenge.url, window.location.href);
      url.searchParams.set("t", String(Date.now()));
      const loaded = await loadImage(url.toString());
      if (!loaded) throw new Error("Could not load the challenge image");

      if (challengeInput) challengeInput.value = challenge.id;
      if (answerInput) {
        answerInput.value = "";
        answerInput.focus();
      }
    } catch {
      // The image control is not essential enough to trap the user; a reload
      // renders a fresh challenge from the server.
      window.location.reload();
    } finally {
      setBusy(false);
    }
  });
})();
