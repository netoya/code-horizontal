import { prettyResponse } from "./prettyResponse";
import { calculateTotal } from "./utils/calc";
import { render } from "./render";

function handleOrder() {
  const total = prettyResponse(calculateTotal(10, 20));
  // a verga realmente
  return render(total);
}

function before() {
  // esto se hace antes
}

function after() {
  // esto se hace despues
}

handleOrder();
