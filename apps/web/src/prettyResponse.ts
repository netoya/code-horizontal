import { prettyBefore } from "./prettyBefore";
import { prettyAfter } from "./prettyAfter";

export function prettyResponse(total: number) {

  prettyBefore();
  console.log("Calculating total...");
  prettyAfter();
  //sera real f
  return `The total is: ${total}`;
}
