// Calls from the Unity build out to the app's page.
mergeInto(LibraryManager.library, {
  NhlReady: function () {
    window.dispatchEvent(new Event("nhl3d-ready"));
  },
  NhlPicture: function (at, length) {
    window.dispatchEvent(new CustomEvent("nhl3d-picture", { detail: new Blob([HEAPU8.slice(at, at + length)], { type: "image/jpeg" }) }));
  },
  NhlLog: function (msg) {
    console.log(UTF8ToString(msg));
  },
});
