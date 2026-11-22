import { ObjectType, Field, ID, Float } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@ObjectType({ description: 'Fruit and salad product item' })
@Entity('products')
export class Product {
  @Field(() => ID, { description: 'Unique product ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @Field({ description: 'Name of the product' })
  @Column()
  name: string;

  @Field({ nullable: true, description: 'Short summary description' })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @Field({ nullable: true, description: 'Detailed comprehensive description for product details page' })
  @Column({ type: 'text', nullable: true })
  detailedDescription?: string;

  @Field(() => Float, { description: 'Regular price in currency units' })
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Field(() => Float, { nullable: true, description: 'Discounted sale price' })
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  salePrice?: number;

  @Field(() => Boolean, { defaultValue: false, description: 'Whether the product is on sale' })
  @Column({ default: false })
  onSale: boolean;

  @Field({ description: 'Category (one of the standard 7 fruit junction categories)' })
  @Column()
  category: string;

  @Field({ nullable: true, description: 'Image asset path or URL' })
  @Column({ nullable: true })
  imageUrl?: string;

  @Field(() => Boolean, { defaultValue: true, description: 'Stock availability status' })
  @Column({ default: true })
  inStock: boolean;

  @Field({ nullable: true, description: 'Serving weight / quantity e.g. 250 Gms, 300 ML' })
  @Column({ nullable: true })
  quantity?: string;

  @Field({ nullable: true, description: 'Preparation process info' })
  @Column({ nullable: true })
  preparation?: string;

  @Field({ nullable: true, description: 'Shelf life info' })
  @Column({ nullable: true })
  shelfLife?: string;

  @Field({ nullable: true, description: 'Storage temperature/conditions' })
  @Column({ nullable: true })
  storage?: string;

  @Field({ nullable: true, description: 'Delivery promise e.g. Fast delivered in kolkata' })
  @Column({ nullable: true })
  delivery?: string;

  @Field({ nullable: true, description: 'Overview of mixed fruits, juices & ingredients for More Info popup' })
  @Column({ type: 'text', nullable: true })
  mixedFruitsAndJuice?: string;

  @Field(() => [String], { nullable: true, description: 'List of individual ingredients' })
  @Column({ type: 'simple-array', nullable: true })
  ingredients?: string[];

  @Field(() => [String], { nullable: true, description: 'Bullet list of key health benefits' })
  @Column({ type: 'simple-array', nullable: true })
  keyBenefits?: string[];

  @Field(() => Date)
  @CreateDateColumn()
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn()
  updatedAt: Date;
}
