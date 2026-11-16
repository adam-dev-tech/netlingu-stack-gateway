const passwordToggle = document.querySelector('[data-password-toggle]');
const passwordInput = document.getElementById(
  passwordToggle?.getAttribute('aria-controls') || ''
);

if (!(passwordToggle instanceof HTMLInputElement) || !(passwordInput instanceof HTMLInputElement)) {
  throw new Error('Password visibility control is missing its password input.');
}

passwordToggle.addEventListener('change', () => {
  passwordInput.type = passwordToggle.checked ? 'text' : 'password';
});
