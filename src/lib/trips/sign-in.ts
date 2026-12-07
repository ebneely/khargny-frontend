// b47 #8: the sign-in page asks for the national-ID profile unless the visitor came from Book (?book=1); every other entry still asks.
export const needsProfile = (hasProfile: boolean, forBooking: boolean) => !hasProfile && !forBooking;
