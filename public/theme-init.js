(function () {
  try {
    var root = document.documentElement;
    root.setAttribute('data-theme', 'light');
    root.classList.remove('dark');
    localStorage.setItem('timu_theme', 'light');

    var savedEasy = localStorage.getItem('timu_easy_mode') === 'true';
    root.setAttribute('data-easy-mode', savedEasy ? 'true' : 'false');
    if (savedEasy) {
      root.classList.add('easy-mode');
    } else {
      root.classList.remove('easy-mode');
    }

    root.lang = 'id';
    localStorage.setItem('timu_locale', 'id');
  } catch (e) {}
})();
