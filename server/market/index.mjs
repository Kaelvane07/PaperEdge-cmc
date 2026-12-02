import { makeCache } from "../util.mjs";
import { createCmc } from "./cmc.mjs";
import { createCmcMarket } from "./cmcmarket.mjs";
import { createArchive } from "./archive.mjs";
import { createStream } from "./stream.mjs";

export function createMarket({ db, key, archive: options = {}, stream: streamOn = false }) {
  const cached = makeCache();
  const { cmc, budget, calls, sample, blocked } = createCmc({ db, key, cached });
  let market;
  const archive = createArchive({ db, cmc, top: () => market.coins(), ...options });
  market = createCmcMarket({ cmc, cached, budget, archive, blocked });
  const stream = streamOn && key ? createStream({ key, db }) : null;
  if (stream) market.useStream(stream);
  return {
    ...market,
    stream,
    apiLog: () => ({ ...calls(), stream: stream?.status() ?? null }),
    apiSample: sample,
    budget,
  };
}
