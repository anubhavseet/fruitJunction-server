import { InputType, Field, ID } from '@nestjs/graphql';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { DeliveryStatus } from '../entities/subscription-delivery.entity';

@InputType({ description: 'Admin update payload for a single daily delivery' })
export class UpdateSubscriptionDeliveryInput {
  @Field(() => ID)
  @IsNotEmpty()
  @IsString()
  deliveryId: string;

  @Field(() => DeliveryStatus)
  @IsEnum(DeliveryStatus)
  status: DeliveryStatus;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  assignedRider?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  proofNote?: string;
}
