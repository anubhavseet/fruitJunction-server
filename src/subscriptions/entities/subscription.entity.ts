import {
  ObjectType,
  Field,
  ID,
  Float,
  Int,
  registerEnumType,
} from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/users.entity';
import { PaymentStatus } from '../../orders/entities/order.entity';
import { SubscriptionPlan } from './subscription-plan.entity';
import { SubscriptionDelivery } from './subscription-delivery.entity';

export enum SubscriptionStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

registerEnumType(SubscriptionStatus, {
  name: 'SubscriptionStatus',
  description: 'Lifecycle status of a customer subscription',
});

export enum DeliveryTimeSlot {
  SLOT_6_8_AM = 'SLOT_6_8_AM',
  SLOT_8_9_AM = 'SLOT_8_9_AM',
}

registerEnumType(DeliveryTimeSlot, {
  name: 'DeliveryTimeSlot',
  description: 'Preferred morning delivery time window',
});

@ObjectType({ description: 'Customer subscription record' })
@Entity('subscriptions')
export class Subscription {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => User)
  @ManyToOne(() => User, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  userId: string;

  @Field(() => SubscriptionPlan)
  @ManyToOne(() => SubscriptionPlan, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'planId' })
  plan: SubscriptionPlan;

  @Column()
  planId: string;

  @Field(() => [SubscriptionDelivery])
  @OneToMany(() => SubscriptionDelivery, (d) => d.subscription, {
    cascade: true,
  })
  deliveries: SubscriptionDelivery[];

  @Field(() => SubscriptionStatus)
  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.PENDING_PAYMENT,
  })
  status: SubscriptionStatus;

  @Field(() => String)
  @Column({ type: 'date' })
  startDate: string;

  @Field(() => String)
  @Column({ type: 'date' })
  endDate: string;

  @Field(() => Int)
  @Column({ type: 'int' })
  totalDeliveries: number;

  @Field(() => Int)
  @Column({ type: 'int', default: 0 })
  completedDeliveries: number;

  @Field(() => Int)
  @Column({ type: 'int' })
  remainingDeliveries: number;

  @Field(() => DeliveryTimeSlot)
  @Column({
    type: 'enum',
    enum: DeliveryTimeSlot,
    default: DeliveryTimeSlot.SLOT_6_8_AM,
  })
  timeSlot: DeliveryTimeSlot;

  @Field(() => String)
  @Column({ type: 'text' })
  deliveryAddress: string;

  @Field(() => String)
  @Column({ type: 'varchar', length: 12 })
  pincode: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Field(() => Float)
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amountPaid: number;

  @Field(() => PaymentStatus)
  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  paymentStatus: PaymentStatus;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  razorpayOrderId?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  razorpayPaymentId?: string;

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
