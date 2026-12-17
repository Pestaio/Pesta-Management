const nf = new Intl.NumberFormat("en-US");
export const fmt = (n: number) => nf.format(n);
export const homes = (n: number) => `${fmt(n)} ${n === 1 ? "home" : "homes"}`;
