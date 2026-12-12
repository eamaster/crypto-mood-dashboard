// Accept bookmarks to the static adapter's file names as well as clean URLs.
export function reroute({ url }) {
  if (url.pathname.endsWith(".html"))
    return url.pathname.replace(/(\/index)?\.html$/, (_, index) =>
      index ? "/" : "",
    );
}
