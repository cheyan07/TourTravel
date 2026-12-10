import * as React from 'react';
import { BookingConfirmationEmail } from '../templates/BookingConfirmationEmail';

export default function BookingConfirmationPreview() {
  return (
    <BookingConfirmationEmail
      firstName="Chetan"
      tourName="The Himalayan Mountain Escape"
      bookingRef="TT-372620"
      departureDate="Nov 2026"
      duration={7}
      amount="19,999"
      currency="INR"
      bookingUrl="http://localhost:5173/my-tours"
      frontendUrl="http://localhost:5173"
    />
  );
}
