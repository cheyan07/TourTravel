import * as React from 'react';
import { WelcomeEmail } from '../templates/WelcomeEmail';

export default function WelcomePreview() {
  return (
    <WelcomeEmail
      firstName="Chetan"
      url="http://localhost:5173/me"
      frontendUrl="http://localhost:5173"
    />
  );
}
