import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface ITransactionVoucher {
  payoutId: Types.ObjectId;
  trxId: string;
  status: string;
  disbursedAt: Date;
  note?: string;
}

export interface IDisbursement extends Document {
  disbursementRef: string;
  payoutIds: Types.ObjectId[];
  disbursementGateway: 'bkash_merchant' | 'nagad_b2c' | 'beftn_bank' | string;
  executedCount: number;
  totalDisbursedAmount: number;
  transactionVouchers: ITransactionVoucher[];
  note?: string;
  executedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const transactionVoucherSchema = new Schema<ITransactionVoucher>(
  {
    payoutId: { type: Schema.Types.ObjectId, ref: 'Payout', required: true },
    trxId: { type: String, required: true },
    status: { type: String, required: true, default: 'success' },
    disbursedAt: { type: Date, default: Date.now },
    note: { type: String },
  },
  { _id: false }
);

const disbursementSchema = new Schema<IDisbursement>(
  {
    disbursementRef: { type: String, required: true, unique: true, index: true },
    payoutIds: [{ type: Schema.Types.ObjectId, ref: 'Payout', required: true }],
    disbursementGateway: { type: String, required: true },
    executedCount: { type: Number, required: true },
    totalDisbursedAmount: { ...MONEY_FIELD, required: true },
    transactionVouchers: [transactionVoucherSchema],
    note: { type: String },
    executedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Disbursement = model<IDisbursement>('Disbursement', disbursementSchema);
