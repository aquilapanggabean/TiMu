(function () {
  try {
    var savedTheme = localStorage.getItem('timu_theme');
    var theme = savedTheme === 'dark' ? 'dark' : 'light';
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    var savedEasy = localStorage.getItem('timu_easy_mode') === 'true';
    root.setAttribute('data-easy-mode', savedEasy ? 'true' : 'false');
    if (savedEasy) {
      root.classList.add('easy-mode');
    } else {
      root.classList.remove('easy-mode');
    }
    var savedLocale = localStorage.getItem('timu_locale');
    root.lang = savedLocale === 'en' ? 'en' : 'id';
  } catch (e) {}
})();
