import { ObjectType, Field, ID, registerEnumType } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';
import { Subscription } from './subscription.entity';

export enum DeliveryStatus {
  SCHEDULED = 'SCHEDULED',
  SKIPPED = 'SKIPPED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  MISSED = 'MISSED',
}

registerEnumType(DeliveryStatus, {
  name: 'DeliveryStatus',
  description: 'Daily scheduled delivery status',
});

@ObjectType({ description: 'Individual daily delivery for a subscription' })
@Entity('subscription_deliveries')
@Index(['deliveryDate', 'status'])
@Unique('UQ_subscription_deliveries_sub_date', ['subscriptionId', 'deliveryDate'])
export class SubscriptionDelivery {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => Subscription)
  @ManyToOne(() => Subscription, (sub) => sub.deliveries, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'subscriptionId' })
  subscription: Subscription;

  @Column()
  subscriptionId: string;

  @Field(() => String)
  @Column({ type: 'date' })
  deliveryDate: string;

  @Field(() => DeliveryStatus)
  @Column({
    type: 'enum',
    enum: DeliveryStatus,
    default: DeliveryStatus.SCHEDULED,
  })
  status: DeliveryStatus;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  assignedRider?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  proofNote?: string;

  @Field(() => Date)
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
