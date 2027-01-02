import { Schema, model } from 'mongoose';

/**
 * Receipt photo for one transaction, stored in MongoDB (free tier,
 * no external service). Kept in its own collection so transaction
 * list queries never carry image data — they only expose hasReceipt.
 * The client compresses to a max ~1200px JPEG before upload and the
 * server caps the stored image at 2 MB.
 */
const receiptSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    transaction: { type: Schema.Types.ObjectId, ref: 'Transaction', required: true, unique: true, index: true },
    contentType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true },
  },
  { timestamps: true },
);

export const Receipt = model('Receipt', receiptSchema);
