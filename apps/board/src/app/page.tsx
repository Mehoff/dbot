import { BRIDGE_PROTOCOL_VERSION } from "@hovorylka/shared";

export default function Home() {
  return (
    <main>
      <h1>Hovorylka</h1>
      <p>Bridge protocol v{BRIDGE_PROTOCOL_VERSION}</p>
    </main>
  );
}
