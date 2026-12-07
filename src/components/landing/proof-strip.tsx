import { SolMark, Tok, type TokName } from "./icons";

const PARTNERS: [TokName | "sol", string, string][] = [
  ["phoenix", "Phoenix", "protects"],
  ["solflare", "Solflare", "wallet"],
  ["backpack", "Backpack", "wallet"],
  ["world", "World", "odds"],
  ["kalshi", "Kalshi", "odds"],
  ["polymarket", "Polymarket", "odds"],
  ["jitosol", "JitoSOL", "Jito"],
  ["hsol", "hSOL", "Helius"],
  ["msol", "mSOL", "Marinade"],
  ["jupsol", "JupSOL", "Jupiter"],
  ["inf", "INF", "Sanctum"],
  ["bsol", "bSOL", "BlazeStake"],
  ["helius", "Helius", "priority fees"],
  ["sol", "Solana", "mainnet"],
];

function Item({ logo, name, role }: { logo: TokName | "sol"; name: string; role: string }) {
  return (
    <span className="mq">
      {logo === "sol" ? <SolMark /> : <Tok name={logo} />}
      {name}
      <small>{role}</small>
    </span>
  );
}

// The names Latch is built on, as a slow marquee.
export function ProofStrip() {
  const row = [...PARTNERS, ...PARTNERS];
  return (
    <>
      <div className="strip wrap">
        <p>Built on Phoenix. Odds from World, Kalshi and Polymarket. Free SOL stakes with the names you know.</p>
      </div>
      <div className="marq" aria-hidden="true">
        <div className="marq-in" style={{ animationDuration: "57s" }}>
          {[...row, ...row].map(([logo, name, role], i) => (
            <Item key={i} logo={logo} name={name} role={role} />
          ))}
        </div>
      </div>
    </>
  );
}
