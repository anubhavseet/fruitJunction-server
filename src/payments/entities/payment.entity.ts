import { ObjectType, Field, ID, Float, registerEnumType } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Order, PaymentStatus } from '../../orders/entities/order.entity';
import { Subscription } from '../../subscriptions/entities/subscription.entity';
import { User } from '../../users/entities/users.entity';

export enum PaymentType {
  ORDER = 'ORDER',
  SUBSCRIPTION = 'SUBSCRIPTION',
}

registerEnumType(PaymentType, {
  name: 'PaymentType',
  description: 'Entity type associated with the payment transaction',
});

@ObjectType({ description: 'Payment transaction record' })
@Entity('payments')
@Index('IDX_payments_razorpayOrderId_unique', ['razorpayOrderId'], { unique: true })
@Index('IDX_payments_razorpayPaymentId_unique', ['razorpayPaymentId'], {
  unique: true,
  where: '"razorpayPaymentId" IS NOT NULL',
})
export class Payment {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => PaymentType)
  @Column({
    type: 'enum',
    enum: PaymentType,
    default: PaymentType.ORDER,
  })
  paymentType: PaymentType;

  @Field(() => Float)
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  @Field(() => String)
  @Column({ type: 'varchar', length: 10, default: 'INR' })
  currency: string;

  @Field(() => String)
  @Column({ type: 'text' })
  razorpayOrderId: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  razorpayPaymentId?: string;

  @Column({ type: 'text', nullable: true })
  razorpaySignature?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 32, nullable: true })
  gatewayMethod?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  failureCode?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  failureReason?: string;

  @Field(() => Float, { defaultValue: 0 })
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  amountRefunded: number;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  razorpayRefundId?: string;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  capturedAt?: Date;

  @Field(() => Boolean, { defaultValue: false })
  @Column({ type: 'boolean', default: false })
  needsManualReview: boolean;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  reviewNote?: string;

  @Field(() => PaymentStatus)
  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  @ManyToOne(() => Order, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order?: Order | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  orderId?: string | null;

  @ManyToOne(() => Subscription, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscriptionId' })
  subscription?: Subscription | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  subscriptionId?: string | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Field(() => ID)
  @Column()
  userId: string;

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
