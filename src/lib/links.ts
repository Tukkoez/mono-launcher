   
                                                                   
                                                   
   
export const LINKS = {
  website: "https://tukkoez.github.io/mono-launcher/",
  github: "https://github.com/Tukkoez/mono-launcher",
  releases: "https://github.com/Tukkoez/mono-launcher/releases",
  privacy: "https://tukkoez.github.io/mono-launcher/privacy.html",
  terms: "https://tukkoez.github.io/mono-launcher/terms.html",
  license: "https://github.com/Tukkoez/mono-launcher/blob/main/LICENSE",
};

export const hasLink = (url: string) => Boolean(url) && !url.includes("YOUR_GITHUB_USER");
