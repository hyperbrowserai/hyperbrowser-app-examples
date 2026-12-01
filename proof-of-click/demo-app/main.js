const count = document.querySelector("#count");
const status = document.querySelector("#status");
let items = 0;

document.querySelector("#add").addEventListener("click", () => {
  items += 1;
  count.textContent = String(items);
  status.textContent = `Added! You now have ${items} item${items === 1 ? "" : "s"} in your cart.`;
});
