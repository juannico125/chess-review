import { useAtomValue } from "jotai";
import { useEngine } from "@/hooks/useEngine";
import { useCurrentPosition } from "@/sections/analysis/hooks/useCurrentPosition";
import { engineNameAtom } from "@/sections/analysis/states";

/** Mantiene el motor y la evaluación de la posición actual durante la revisión. */
export default function ReviewEngine() {
  const engineName = useAtomValue(engineNameAtom);
  const engine = useEngine(engineName);
  useCurrentPosition(engine);
  return null;
}
