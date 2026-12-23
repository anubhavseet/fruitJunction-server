import { InputType, Field, ID } from '@nestjs/graphql';
import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

@InputType({ description: 'Send a pre-approved Meta WhatsApp template message' })
export class SendWhatsAppTemplateInput {
  @Field(() => ID)
  @IsString()
  @IsNotEmpty()
  conversationId: string;

  @Field(() => String)
  @IsString()
  @IsNotEmpty()
  templateName: string;

  @Field(() => [String], { nullable: true, defaultValue: [] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variables?: string[];

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  linkedOrderId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  linkedSubscriptionId?: string;
}

@InputType({ description: 'Open or initiate a WhatsApp chat directly from an order, user, or subscription' })
export class StartWhatsAppChatInput {
  @Field(() => String)
  @IsString()
  @IsNotEmpty()
  phone: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  customerName?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  userId?: string;
}
