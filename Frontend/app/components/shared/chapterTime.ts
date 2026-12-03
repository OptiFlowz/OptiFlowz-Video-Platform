import { cueTime } from "./captionDocument";

/** Chapter timestamps use whole seconds. */
export function chapterStartSeconds(timestamp: string) {
  return cueTime(timestamp + ".000") / 1000;
}
