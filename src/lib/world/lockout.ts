// A resident locked out of their home, in the words people use for it. Mike takes every lockout at once, day or night,
// so World treats one as an emergency: it pops up on the board like a fire or a gas smell.
export const LOCKOUT = /\block(ed|s)?[\s-]*out\b|\blockouts?\b|\bcan('|\u2019)?t get (back )?in(to)? (my|the|our|their|his|her) (home|house|apartment|unit|place|door)|\b(lost|forgot|left) (my|the|our|their|his|her) keys?\b/i;
