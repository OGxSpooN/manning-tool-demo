import { todayISO } from "./util.js";

const FIRST = ["Mike", "Jess", "Carlos", "Andre", "Rob", "Chris", "Ethan", "Pete", "Derek", "Tony", "Victor", "Luis", "Jake", "Kyle", "Steve", "Wade", "Alex", "Dan", "Nate", "Ben", "Hector", "Sam", "Jose", "Brett", "Troy", "Omar", "Travis", "Hank", "Paul", "Zach", "Russ", "Frank", "Shawn", "Garrett", "Ray", "Doug", "Kevin", "Marcus", "Tyler", "Walt", "Greg", "Leo", "Phil", "Rudy", "Eddie", "Brian", "Matt", "Nick", "Vince", "Oscar"];
const LAST = ["Evans", "Upton", "Castillo", "Doyle", "Sullivan", "Lambert", "Griffin", "Novak", "Hale", "Reyes", "Bennett", "Moreno", "Jensen", "Greene", "Foster", "Lombardi", "Vaughn", "Keller", "Parker", "Yates", "Quinn", "Zimmerman", "Baker", "Hughes", "Price", "Ward", "Brooks", "Cole", "Hayes", "Murray"];
const SHOP_A = ["Basin", "Klamath", "Rogue", "Summit", "Valley", "Iron", "Northgate", "Lakeside", "Cedar", "Granite", "Maple", "Riverbend", "Fairview", "Bear Creek", "Blue Heron", "Red Oak", "Stonebridge", "Hilltop", "Eastgate", "Copper Hill", "Quarry Road", "Pine Creek", "Mill Race", "Old Mill", "Twin Pines", "Union Street", "Westbrook", "Town Line", "Forge", "Harbor"];
const SHOP_B = ["Auto Repair", "Diesel & Fleet", "Tire & Brake", "Collision", "Garage", "Service Center", "Truck Center", "Motors", "Automotive", "Body Shop", "Transmission", "Muffler", "Lube", "Fleet Service", "Welding"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const PAY = ["Visa", "Mastercard", "ACH debit", "Weekly cash"];

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WALKIN_SHOP = {
  id: "walkin",
  name: "Walk-In / Truck Counter",
  address: "On the truck",
  contact: "Customer",
  email: "",
  phone: "",
  lat: 0,
  lng: 0,
  routeDay: "",
  sample: true,
};

export function generateRouteSeed(options) {
  const shopCount = (options && options.shopCount) || 250;
  const rand = mulberry32((options && options.seed) || 20261223);
  const shops = [WALKIN_SHOP];
  const customers = [];
  const payments = [];
  const originLat = 42.2249;
  const originLng = -121.7817;

  for (let i = 0; i < shopCount; i++) {
    const name = SHOP_A[i % SHOP_A.length] + " " + SHOP_B[i % SHOP_B.length] + (i >= SHOP_A.length ? " " + (Math.floor(i / SHOP_A.length) + 1) : "");
    const shop = {
      id: "shop-" + String(i + 1).padStart(3, "0"),
      name,
      address: 100 + i + " Route Rd",
      contact: "",
      email: "",
      phone: "",
      lat: originLat + (rand() - 0.5) * 1.4,
      lng: originLng + (rand() - 0.5) * 1.8,
      routeDay: DAYS[i % DAYS.length],
      sample: true,
    };
    const techs = i % 3 === 0 ? 2 : 1;
    for (let t = 0; t < techs; t++) {
      const first = FIRST[Math.floor(rand() * FIRST.length)];
      const last = LAST[Math.floor(rand() * LAST.length)];
      const id = "cust-" + String(customers.length + 1).padStart(3, "0");
      const weekly = [25, 30, 35, 40, 45, 50, 60, 75][Math.floor(rand() * 8)];
      const declined = rand() < 0.12;
      const missed = !declined && rand() < 0.06;
      const balance = declined || missed ? weekly * (1 + Math.floor(rand() * 4)) : Math.round(rand() * weekly);
      const cust = {
        id,
        name: first + " " + last,
        shopId: shop.id,
        shopName: shop.name,
        phone: "(555) " + String(100 + Math.floor(rand() * 800)).padStart(3, "0") + "-" + String(1000 + Math.floor(rand() * 9000)).slice(-4),
        email: (first + "." + last + customers.length).toLowerCase() + "@example.com",
        balance,
        weeklyPayment: weekly,
        payMethod: PAY[Math.floor(rand() * PAY.length)],
        cardExp: rand() < 0.15 ? "0" + (1 + Math.floor(rand() * 9)) + "/26" : "0" + (1 + Math.floor(rand() * 9)) + "/28",
        lastVisit: offsetDate(-Math.floor(rand() * 40)),
        lastPurchase: offsetDate(-Math.floor(rand() * 45)),
        lastPayment: offsetDate(declined || missed ? -7 - Math.floor(rand() * 10) : -Math.floor(rand() * 8)),
        routeDay: shop.routeDay,
        notes: "",
        sample: true,
      };
      if (!shop.contact) {
        shop.contact = cust.name;
        shop.email = cust.email;
        shop.phone = cust.phone;
      }
      customers.push(cust);
      if (declined || missed) {
        payments.push({
          id: "pay-" + id,
          customerId: id,
          amount: weekly,
          status: declined ? "declined" : "missed",
          date: cust.lastPayment,
          reason: declined ? "Card declined" : "Weekly payment missed",
          source: "demo",
          resolved: false,
          followUpOpened: false,
        });
      }
    }
    shops.push(shop);
  }

  return { shops, customers, payments, generatedAt: todayISO() };
}

function offsetDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

export function seedCounts(seed) {
  return {
    shops: (seed.shops || []).filter((s) => s.id !== "walkin").length,
    customers: (seed.customers || []).length,
    paymentIssues: (seed.payments || []).length,
  };
}
