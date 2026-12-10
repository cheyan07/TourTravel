import * as React from 'react';
import { PaymentFailedEmail } from '../templates/PaymentFailedEmail';

export default function PaymentFailedPreview() {
  return (
    <PaymentFailedEmail
      firstName="Chetan"
      tourName="The Sahyadri Adventure Trail"
      bookingRef="TT-892104"
      retryUrl="http://localhost:5173/tours"
      frontendUrl="http://localhost:5173"
    />
  );
}
