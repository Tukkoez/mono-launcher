export function PlayerAvatar({ size, placeholder = "steve" }: {
  size?: "small" | "large";
  placeholder?: "steve" | "none";
}) {
  const none = placeholder === "none";
  return (
    <span className={`avatar${size ? ` ${size}` : ""}${none ? " placeholder" : ""}`} aria-hidden="true">
      {none ? <UserSilhouette /> : <SteveHead />}
    </span>
  );
}

function UserSilhouette() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20.2c.6-3.8 3.6-5.7 7.2-5.7s6.6 1.9 7.2 5.7" />
    </svg>
  );
}

function SteveHead() {
  return (
    <svg viewBox="0 0 8 8" shapeRendering="crispEdges" focusable="false">
      <rect width="8" height="8" fill="#2b1d14" />
      <rect x="1" y="2" width="6" height="5" fill="#b5835a" />
      <rect x="0" y="2" width="1" height="4" fill="#2b1d14" />
      <rect x="7" y="2" width="1" height="4" fill="#2b1d14" />
      <rect x="1" y="2" width="6" height="1" fill="#3a281a" />
      <rect x="1" y="3" width="1" height="1" fill="#e9e9e9" />
      <rect x="2" y="3" width="1" height="1" fill="#4a63a8" />
      <rect x="5" y="3" width="1" height="1" fill="#4a63a8" />
      <rect x="6" y="3" width="1" height="1" fill="#e9e9e9" />
      <rect x="3" y="4" width="2" height="1" fill="#9a6843" />
      <rect x="2" y="5" width="4" height="1" fill="#70412f" />
      <rect x="1" y="6" width="6" height="1" fill="#9a6843" />
      <rect x="2" y="7" width="4" height="1" fill="#8a5a3c" />
    </svg>
  );
}
