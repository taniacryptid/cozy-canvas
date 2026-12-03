import { useEffect, useState } from "react";
import { handleAuthCallback } from "@netlify/identity";
import Gallery from "./components/Gallery";
import Editor from "./components/Editor";
import LogoStudio, { type AuthCallbackState } from "./components/LogoStudio";

const STUDIO_PATH = "/logo-studio";
const AUTH_HASH = /(invite_token|recovery_token|confirmation_token|email_change_token|access_token|error)=/;

export default function App() {
  const [openId, setOpenId] = useState<string | null>(null);
  const [path, setPath] = useState(() => window.location.pathname);
  const [callback, setCallback] = useState<AuthCallbackState>(null);
  const [callbackChecked, setCallbackChecked] = useState(() => !AUTH_HASH.test(window.location.hash));

  const navigate = (to: string) => {
    if (window.location.pathname !== to) window.history.pushState(null, "", to);
    setPath(to);
  };

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Identity emails (invites, password resets) link back to the site with a token in the hash.
  useEffect(() => {
    if (callbackChecked) return;
    handleAuthCallback()
      .then((result) => {
        if (!result) return;
        if (result.type === "invite" && result.token) setCallback({ type: "invite", token: result.token });
        else if (result.type === "recovery") setCallback({ type: "recovery" });
        navigate(STUDIO_PATH);
      })
      .catch(() => navigate(STUDIO_PATH))
      .finally(() => setCallbackChecked(true));
  }, [callbackChecked]);

  if (!callbackChecked) return <div className="center-msg muted">Signing you in…</div>;
  if (openId) return <Editor id={openId} onClose={() => setOpenId(null)} />;
  if (path === STUDIO_PATH) {
    return (
      <LogoStudio
        callback={callback}
        onClose={() => navigate("/")}
        onOpenArtwork={(id) => { navigate("/"); setOpenId(id); }}
      />
    );
  }
  return <Gallery onOpen={setOpenId} onOpenLogoStudio={() => navigate(STUDIO_PATH)} />;
}
