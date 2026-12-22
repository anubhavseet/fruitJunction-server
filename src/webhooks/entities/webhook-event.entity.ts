import { ObjectType, Field, ID, registerEnumType } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export enum WebhookEventStatus {
  RECEIVED = 'RECEIVED',
  PROCESSED = 'PROCESSED',
  IGNORED = 'IGNORED',
  FAILED = 'FAILED',
}

registerEnumType(WebhookEventStatus, {
  name: 'WebhookEventStatus',
  description: 'Processing status for an incoming Razorpay webhook event',
});

@ObjectType({ description: 'Audit & idempotency record for Razorpay webhook deliveries' })
@Entity('webhook_events')
@Index('IDX_webhook_events_eventId_unique', ['eventId'], { unique: true })
export class WebhookEvent {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => String)
  @Column({ type: 'text' })
  eventId: string;

  @Field(() => String)
  @Column({ type: 'varchar', length: 100 })
  eventType: string;

  @Field(() => String, { nullable: true })
  @Index()
  @Column({ type: 'text', nullable: true })
  razorpayOrderId?: string | null;

  @Field(() => String, { nullable: true })
  @Index()
  @Column({ type: 'text', nullable: true })
  razorpayPaymentId?: string | null;

  @Field(() => WebhookEventStatus)
  @Column({
    type: 'enum',
    enum: WebhookEventStatus,
    default: WebhookEventStatus.RECEIVED,
  })
  status: WebhookEventStatus;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  errorMessage?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  payload?: Record<string, unknown> | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  processedAt?: Date | null;

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
