import { ObjectType, Field, ID, Float, Int } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@ObjectType({ description: 'Available subscription plan template' })
@Entity('subscription_plans')
export class SubscriptionPlan {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field(() => String)
  @Column({ type: 'text', unique: true })
  slug: string;

  @Field(() => String)
  @Column({ type: 'text' })
  name: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  tag?: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  badge?: string;

  @Field(() => String)
  @Column({ type: 'text' })
  description: string;

  @Field(() => Float)
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Field(() => String)
  @Column({ type: 'text', default: 'month' })
  periodLabel: string;

  @Field(() => Int)
  @Column({ type: 'int' })
  durationDays: number;

  @Field(() => [String])
  @Column({
    type: 'text',
    array: true,
    default: () => "ARRAY['MON','TUE','WED','THU','FRI','SAT']::text[]",
  })
  deliveryDays: string[];

  @Field(() => [String])
  @Column({ type: 'text', array: true, default: () => "ARRAY[]::text[]" })
  features: string[];

  @Field(() => Boolean)
  @Column({ default: false })
  popular: boolean;

  @Field(() => Boolean)
  @Column({ default: true })
  isActive: boolean;

  @Field(() => Int)
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Field(() => Date)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
