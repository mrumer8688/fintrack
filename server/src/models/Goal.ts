import { Schema, model } from 'mongoose';

const goalSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    target: { type: Number, required: true, min: 0 },
    saved: { type: Number, default: 0 },
    deadline: { type: Date, default: null },
    color: { type: String, default: '#e85d04' },
  },
  { timestamps: true },
);

goalSchema.index({ user: 1, createdAt: 1 });

export const Goal = model('Goal', goalSchema);
