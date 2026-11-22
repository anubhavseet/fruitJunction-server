import { InputType, Field, Float } from '@nestjs/graphql';
import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  Min,
  IsArray,
} from 'class-validator';

@InputType({ description: 'Data required to create a new product' })
export class CreateProductInput {
  @Field({ description: 'Product title or name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @Field({ nullable: true, description: 'Product short description' })
  @IsOptional()
  @IsString()
  description?: string;

  @Field({ nullable: true, description: 'Detailed comprehensive description for product details page' })
  @IsOptional()
  @IsString()
  detailedDescription?: string;

  @Field(() => Float, { description: 'Regular price' })
  @IsNumber()
  @Min(0)
  price: number;

  @Field(() => Float, { nullable: true, description: 'Discounted sale price' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  salePrice?: number;

  @Field(() => Boolean, { nullable: true, defaultValue: false, description: 'On sale status' })
  @IsOptional()
  @IsBoolean()
  onSale?: boolean;

  @Field({ description: 'Category name' })
  @IsString()
  @IsNotEmpty()
  category: string;

  @Field({ nullable: true, description: 'Image asset path or URL' })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @Field(() => Boolean, { nullable: true, defaultValue: true, description: 'In-stock status' })
  @IsOptional()
  @IsBoolean()
  inStock?: boolean;

  @Field({ nullable: true, description: 'Serving weight / quantity e.g. 250 Gms, 300 ML' })
  @IsOptional()
  @IsString()
  quantity?: string;

  @Field({ nullable: true, description: 'Preparation process info' })
  @IsOptional()
  @IsString()
  preparation?: string;

  @Field({ nullable: true, description: 'Shelf life info' })
  @IsOptional()
  @IsString()
  shelfLife?: string;

  @Field({ nullable: true, description: 'Storage conditions' })
  @IsOptional()
  @IsString()
  storage?: string;

  @Field({ nullable: true, description: 'Delivery promise e.g. Fast delivered in kolkata' })
  @IsOptional()
  @IsString()
  delivery?: string;

  @Field({ nullable: true, description: 'Overview of mixed fruits/juices for More Info popup' })
  @IsOptional()
  @IsString()
  mixedFruitsAndJuice?: string;

  @Field(() => [String], { nullable: true, description: 'Ingredients list' })
  @IsOptional()
  @IsArray()
  ingredients?: string[];

  @Field(() => [String], { nullable: true, description: 'Key benefits list' })
  @IsOptional()
  @IsArray()
  keyBenefits?: string[];
}
