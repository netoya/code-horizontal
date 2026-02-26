import { prettyResponse } from "./prettyResponse";
import { calculateTotal } from "./utils/calc";

function handleOrder() {
  const total = prettyResponse(calculateTotal(10, 20));

  return total;
}

handleOrder();
