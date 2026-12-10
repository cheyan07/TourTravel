import * as React from 'react';
import { PasswordResetEmail } from '../templates/PasswordResetEmail';

export default function PasswordResetPreview() {
  return (
    <PasswordResetEmail
      firstName="Chetan"
      resetURL="http://localhost:5173/reset-password/sample-secure-token-8921"
      frontendUrl="http://localhost:5173"
    />
  );
}
