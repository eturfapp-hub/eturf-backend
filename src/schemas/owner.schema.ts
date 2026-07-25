import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OwnerOnboardingSchema = z.object({
  nidNumber: z.string().min(10).openapi({ example: '1992269584739201' }),
  tradeLicenseNumber: z.string().openapi({ example: 'TRAD/DNCC/012938/2025' }),
  businessName: z.string().openapi({ example: 'Dhaka Sports Management Ltd.' }),
  businessAddress: z.string().openapi({ example: 'House 4, Road 12, Banani, Dhaka' }),
  bankName: z.string().openapi({ example: 'Dutch-Bangla Bank PLC' }),
  accountNumber: z.string().openapi({ example: '1071200034928' }),
  accountHolderName: z.string().openapi({ example: 'Tanvir Ahmed' }),
});

export const OwnerOnboardingComponent = registry.register('OwnerOnboarding', OwnerOnboardingSchema);
export type IOwnerOnboardingDto = z.infer<typeof OwnerOnboardingSchema>;
