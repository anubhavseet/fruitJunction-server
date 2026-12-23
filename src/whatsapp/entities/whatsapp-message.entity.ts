import { ObjectType, Field, ID, registerEnumType } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { WhatsAppConversation } from './whatsapp-conversation.entity';

export enum WhatsAppMessageDirection {
  INBOUND = 'INBOUND',
  OUTBOUND = 'OUTBOUND',
}

registerEnumType(WhatsAppMessageDirection, { name: 'WhatsAppMessageDirection' });

export enum WhatsAppMessageSource {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
  BOT = 'BOT',
  NOTIFICATION = 'NOTIFICATION',
}

registerEnumType(WhatsAppMessageSource, { name: 'WhatsAppMessageSource' });

export enum WhatsAppMessageType {
  TEXT = 'TEXT',
  TEMPLATE = 'TEMPLATE',
  INTERACTIVE = 'INTERACTIVE',
  IMAGE = 'IMAGE',
  DOCUMENT = 'DOCUMENT',
}

registerEnumType(WhatsAppMessageType, { name: 'WhatsAppMessageType' });

export enum WhatsAppDeliveryStatus {
  QUEUED = 'QUEUED',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
}

registerEnumType(WhatsAppDeliveryStatus, { name: 'WhatsAppDeliveryStatus' });

@ObjectType({ description: 'Single inbound or outbound WhatsApp message' })
@Entity('whatsapp_messages')
@Index('IDX_wa_messages_waMessageId_unique', ['waMessageId'], {
  unique: true,
  where: '"waMessageId" IS NOT NULL',
})
@Index(['conversationId', 'createdAt'])
export class WhatsAppMessage {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => WhatsAppConversation, (c) => c.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversationId' })
  conversation?: WhatsAppConversation;

  @Field(() => ID)
  @Column({ type: 'uuid' })
  conversationId: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  waMessageId?: string | null;

  @Field(() => WhatsAppMessageDirection)
  @Column({ type: 'enum', enum: WhatsAppMessageDirection })
  direction: WhatsAppMessageDirection;

  @Field(() => WhatsAppMessageSource)
  @Column({ type: 'enum', enum: WhatsAppMessageSource })
  source: WhatsAppMessageSource;

  @Field(() => WhatsAppMessageType)
  @Column({
    type: 'enum',
    enum: WhatsAppMessageType,
    default: WhatsAppMessageType.TEXT,
  })
  type: WhatsAppMessageType;

  @Field(() => String)
  @Column({ type: 'text' })
  body: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 120, nullable: true })
  templateName?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown> | null;

  @Field(() => WhatsAppDeliveryStatus)
  @Column({
    type: 'enum',
    enum: WhatsAppDeliveryStatus,
    default: WhatsAppDeliveryStatus.QUEUED,
  })
  deliveryStatus: WhatsAppDeliveryStatus;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  errorMessage?: string | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  linkedOrderId?: string | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  linkedSubscriptionId?: string | null;

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
