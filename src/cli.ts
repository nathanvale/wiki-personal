import { contractFor, runProcess } from "agent-cli-kernel";
import { programsAddon } from "agent-cli-kernel/addons/programs";
import { commands } from "./commands.ts";
import { usePathParser } from "./commands/program-path.ts";

const contract = contractFor({
  cli: "wiki-personal",
  commands,
  installedAddons: ["programs"],
});
usePathParser(contract.boundary.path);

await runProcess(contract, { addons: { programs: programsAddon() } })(
  process.argv.slice(2),
);
