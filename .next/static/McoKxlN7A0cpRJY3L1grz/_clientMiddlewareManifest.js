self.__MIDDLEWARE_MATCHERS = [
  {
    "regexp": "^(?:\\/(_next\\/data\\/[^/]{1,}))?(?:\\/((?!_next|api|auth\\/callback|favicon.ico|icon.svg|robots.txt|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|svg|webp|ico|webmanifest)$).*))(\\.json|\\.rsc|\\.segments\\/.+\\.segment\\.rsc)?[\\/#\\?]?$",
    "originalSource": "/((?!_next|api|auth/callback|favicon.ico|icon.svg|robots.txt|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|svg|webp|ico|webmanifest)$).*)"
  }
];self.__MIDDLEWARE_MATCHERS_CB && self.__MIDDLEWARE_MATCHERS_CB()