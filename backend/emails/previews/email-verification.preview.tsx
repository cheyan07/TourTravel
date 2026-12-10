import * as React from 'react';
import { EmailVerificationEmail } from '../templates/EmailVerificationEmail';

export default function EmailVerificationPreview() {
  return (
    <EmailVerificationEmail firstName="Alex" otp="849201" frontendUrl="http://localhost:5173" />
  );
}
