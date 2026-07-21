const STORAGE_KEY = "atlas_flip_v1";
const defaults = {
  salePrice: 85, buyPrice: 35, buyTax: 3.2, inboundShipping: 4,
  buyerShipping: 0, shippingLabel: 5, packaging: 1, grading: 0, otherCosts: 0,
  buyerTaxRate: 8, promoted: false, promotedRate: 2, taxReserve: 30,
  roiTarget: 35, minimumProfit: 15, sold90: 24, activeListings: 18,
  monthlySalesTarget: 5, sellThroughTarget: 50, averageSold: 82, lowSold: 72, highSold: 94
};
const numericKeys = Object.keys(defaults).filter(key => key !== "promoted");
let state = load();

function load() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return { ...defaults };
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function money(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: 2
  }).format(Number(value) || 0);
}

function ebayFee(feeBase) {
  const variable =
    Math.min(feeBase, 7500) * 0.1325 +
    Math.max(0, feeBase - 7500) * 0.0235;
  return variable + (feeBase <= 10 ? 0.3 : 0.4);
}

function calculate() {
  const saleSubtotal = state.salePrice + state.buyerShipping;
  const estimatedBuyerTax = saleSubtotal * state.buyerTaxRate / 100;
  const feeBase = saleSubtotal + estimatedBuyerTax;
  const finalValueFee = ebayFee(feeBase);
  const promotedFee = state.promoted ? feeBase * state.promotedRate / 100 : 0;
  const invested = state.buyPrice + state.buyTax + state.inboundShipping +
    state.grading + state.packaging + state.otherCosts;
  const sellingCosts = finalValueFee + promotedFee + state.shippingLabel;
  const preTaxProfit = saleSubtotal - invested - sellingCosts;
  const taxReserve = Math.max(0, preTaxProfit) * state.taxReserve / 100;
  const afterTaxProfit = preTaxProfit - taxReserve;
  const roi = invested > 0 ? afterTaxProfit / invested * 100 : 0;
  const margin = state.salePrice > 0 ? afterTaxProfit / state.salePrice * 100 : 0;
  const salesPerMonth = state.sold90 / 3;
  const sellThrough = state.sold90 + state.activeListings > 0
    ? state.sold90 / (state.sold90 + state.activeListings) * 100 : 0;

  const profitPass = roi >= state.roiTarget && afterTaxProfit >= state.minimumProfit;
  const demandPass = salesPerMonth >= state.monthlySalesTarget;
  const competitionPass = sellThrough >= state.sellThroughTarget;

  const fixedInvestment = state.buyTax + state.inboundShipping + state.grading +
    state.packaging + state.otherCosts;
  const taxKeep = 1 - state.taxReserve / 100;
  const target = state.roiTarget / 100;
  const maxBuy = Math.max(0,
    (taxKeep * (saleSubtotal - sellingCosts - fixedInvestment) - target * fixedInvestment) /
    Math.max(.01, taxKeep + target)
  );

  const profitAtSale = sale => {
    const subtotal = sale + state.buyerShipping;
    const base = subtotal * (1 + state.buyerTaxRate / 100);
    const fees = ebayFee(base) +
      (state.promoted ? base * state.promotedRate / 100 : 0) +
      state.shippingLabel;
    return subtotal - invested - fees;
  };
  let low = 0;
  let high = Math.max(100, state.salePrice * 3, invested * 3);
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (profitAtSale(middle) >= 0) high = middle;
    else low = middle;
  }

  return {
    estimatedBuyerTax, finalValueFee, promotedFee, invested, preTaxProfit,
    taxReserve, afterTaxProfit, roi, margin, salesPerMonth, sellThrough,
    profitPass, demandPass, competitionPass,
    overallPass: profitPass && demandPass && competitionPass,
    maxBuy, breakEven: high
  };
}

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function setSignal(id, pass) {
  const element = document.getElementById(id);
  element.classList.toggle("pass", pass);
  element.classList.toggle("fail", !pass);
  element.querySelector(".signal-top small").textContent = pass ? "PASS" : "FAIL";
}

function render() {
  const result = calculate();
  const verdict = document.getElementById("verdict");
  verdict.className = `verdict ${result.overallPass ? "good" : "bad"}`;
  setText("verdictMark", result.overallPass ? "✓" : "×");
  setText("verdictTitle", result.overallPass ? "GOOD FLIP" : "SKIP IT");

  const reasons = [
    !result.profitPass && `profit needs ${state.roiTarget}% ROI and ${money(state.minimumProfit)}`,
    !result.demandPass && `demand is below ${state.monthlySalesTarget} sales per month`,
    !result.competitionPass && `sell-through is below ${state.sellThroughTarget}%`
  ].filter(Boolean);
  setText("verdictText", result.overallPass
    ? `${money(result.afterTaxProfit)} after-tax profit with ${result.roi.toFixed(1)}% return.`
    : `Fails because ${reasons.join(" and ")}.`);

  setSignal("profitSignal", result.profitPass);
  setSignal("demandSignal", result.demandPass);
  setSignal("sellSignal", result.competitionPass);
  setText("roiValue", `${result.roi.toFixed(1)}% ROI`);
  setText("profitRule", `${money(result.afterTaxProfit)} after tax • needs ${state.roiTarget}% and ${money(state.minimumProfit)}`);
  setText("demandValue", `${result.salesPerMonth.toFixed(1)} sales/mo`);
  setText("demandRule", `${state.sold90} sold in 90 days • needs ${state.monthlySalesTarget}/mo`);
  setText("sellValue", `${result.sellThrough.toFixed(1)}%`);
  setText("sellRule", `${state.activeListings} active listings • needs ${state.sellThroughTarget}%`);

  setText("preTax", money(result.preTaxProfit));
  setText("taxReserveResult", money(result.taxReserve));
  setText("taxReserveCaption", `${state.taxReserve}% of positive profit`);
  setText("afterTax", money(result.afterTaxProfit));
  setText("margin", `${result.margin.toFixed(1)}% net margin`);
  setText("maxBuy", money(result.maxBuy));
  setText("invested", money(result.invested));
  setText("buyerTaxResult", money(result.estimatedBuyerTax));
  setText("ebayFeeResult", `−${money(result.finalValueFee)}`);
  setText("promotedFeeResult", `−${money(result.promotedFee)}`);
  setText("shippingResult", `−${money(state.shippingLabel)}`);
  setText("breakEven", money(result.breakEven));

  const difference = state.averageSold > 0
    ? (state.salePrice - state.averageSold) / state.averageSold * 100 : 0;
  const priceNote = document.getElementById("priceNote");
  priceNote.className = `price-note ${difference > 10 ? "warn" : "safe"}`;
  setText("priceTitle", difference > 10 ? "Price warning" : "Price looks realistic");
  setText("priceText",
    `Your prediction is ${Math.abs(difference).toFixed(1)}% ${difference >= 0 ? "above" : "below"} the recent average.` +
    (state.lowSold && state.highSold ? ` Comp range: ${money(state.lowSold)}–${money(state.highSold)}.` : "")
  );
  document.getElementById("promotedField").style.display = state.promoted ? "block" : "none";
  save();
}

numericKeys.forEach(key => {
  const input = document.getElementById(key);
  input.value = state[key] || "";
  input.addEventListener("input", () => {
    state[key] = Math.max(0, Number(input.value) || 0);
    render();
  });
});

const promoted = document.getElementById("promoted");
promoted.checked = state.promoted;
promoted.addEventListener("change", () => {
  state.promoted = promoted.checked;
  render();
});

document.getElementById("reset").addEventListener("click", () => {
  state = { ...defaults };
  numericKeys.forEach(key => {
    document.getElementById(key).value = state[key] || "";
  });
  promoted.checked = state.promoted;
  render();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js"));
}

render();
