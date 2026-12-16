/**
 * Public links shown in Settings. The website uses its own copy in
 * `website/app.js`, because it is plain static JS.
 */
export const LINKS = {
  website: "https://tukkoez.github.io/mono-launcher/",
  github: "https://github.com/Tukkoez/mono-launcher",
  releases: "https://github.com/Tukkoez/mono-launcher/releases",
  skinServer: "https://github.com/Tukkoez/mono-launcher/tree/main/services/skin-api",
  privacy: "https://tukkoez.github.io/mono-launcher/privacy.html",
  license: "https://github.com/Tukkoez/mono-launcher/blob/main/LICENSE",
};

export const hasLink = (url: string) => Boolean(url) && !url.includes("YOUR_GITHUB_USER");
