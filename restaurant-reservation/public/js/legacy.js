// Only runs in very old browsers (e.g. Internet Explorer) that cannot run the app.
// Written in old JavaScript on purpose.
(function () {
  var main = document.getElementById('app');
  if (!main) return;
  main.innerHTML = '<p class="noscript">Your browser is too old for this page. Please use a current version of Chrome, Edge, Firefox or Safari.<br>' +
    'Ihr Browser ist zu alt für diese Seite. Bitte verwenden Sie eine aktuelle Version von Chrome, Edge, Firefox oder Safari.</p>';
})();
