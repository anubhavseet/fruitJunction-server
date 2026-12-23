import { ObjectType, Field, ID, Int, registerEnumType } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/users.entity';
import { WhatsAppMessage } from './whatsapp-message.entity';

export enum WhatsAppConversationStatus {
  OPEN = 'OPEN',
  RESOLVED = 'RESOLVED',
}

registerEnumType(WhatsAppConversationStatus, {
  name: 'WhatsAppConversationStatus',
  description: 'Open or resolved state of a WhatsApp support thread',
});

@ObjectType({ description: 'WhatsApp conversation thread with a customer' })
@Entity('whatsapp_conversations')
@Index('IDX_wa_conversations_waId_unique', ['waId'], { unique: true })
export class WhatsAppConversation {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => String)
  @Column({ type: 'varchar', length: 24 })
  waId: string;

  @Field(() => User, { nullable: true })
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user?: User | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  userId?: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  customerName?: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  lastMessageText?: string | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt?: Date | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  lastCustomerMessageAt?: Date | null;

  @Field(() => Int)
  @Column({ type: 'int', default: 0 })
  unreadCount: number;

  @Field(() => Boolean)
  @Column({ type: 'boolean', default: false })
  botPaused: boolean;

  @Field(() => WhatsAppConversationStatus)
  @Column({
    type: 'enum',
    enum: WhatsAppConversationStatus,
    default: WhatsAppConversationStatus.OPEN,
  })
  status: WhatsAppConversationStatus;

  @OneToMany(() => WhatsAppMessage, (msg) => msg.conversation)
  messages?: WhatsAppMessage[];

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
