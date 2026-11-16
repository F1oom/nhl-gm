// Calls from the Unity build out to the app's page.
mergeInto(LibraryManager.library, {
  NhlReady: function () {
    window.dispatchEvent(new Event("nhl3d-ready"));
  },
  NhlLog: function (msg) {
    console.log(UTF8ToString(msg));
  },
});
