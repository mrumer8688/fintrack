import { Schema, model } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Never returned by default; login explicitly selects it.
    passwordHash: { type: String, required: true, select: false },
    currency: {
      type: String,
      enum: ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'],
      default: 'PKR',
    },
    settings: {
      theme: { type: String, enum: ['light', 'dark'], default: 'light' },
      notifications: {
        billReminders: { type: Boolean, default: true },
        budgetAlerts: { type: Boolean, default: true },
        weeklySummary: { type: Boolean, default: false },
      },
    },
    notificationState: [
      {
        key: { type: String, required: true },
        status: { type: String, enum: ['read', 'dismissed'], required: true },
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    // Password reset: only the SHA-256 hash of the token is stored.
    resetTokenHash: { type: String, default: null, select: false },
    resetTokenExpires: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);

export const User = model('User', userSchema);
