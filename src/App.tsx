import { useState } from "react";
import Gallery from "./components/Gallery";
import Editor from "./components/Editor";

export default function App() {
  const [openId, setOpenId] = useState<string | null>(null);
  return openId ? <Editor id={openId} onClose={() => setOpenId(null)} /> : <Gallery onOpen={setOpenId} />;
}
