import { Field, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { BlogPostStatus } from '../entities/blog-post.entity';

@InputType({ description: 'FAQ entry for a blog article' })
export class BlogFaqInput {
  @Field()
  @IsString()
  @IsNotEmpty()
  q: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  a: string;
}

@InputType({ description: 'Input payload to create a blog article' })
export class CreateBlogPostInput {
  @Field({
    nullable: true,
    description: 'Optional custom slug; auto-generated from title if omitted',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  slug?: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  title: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  metaDescription: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  excerpt: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  category: string;

  @Field({ description: 'Article body in Markdown format' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImage?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  readTime?: string;

  @Field(() => BlogPostStatus, {
    nullable: true,
    defaultValue: BlogPostStatus.DRAFT,
  })
  @IsOptional()
  @IsEnum(BlogPostStatus)
  status?: BlogPostStatus;

  @Field({ nullable: true, description: 'ISO timestamp for publication date' })
  @IsOptional()
  @IsDateString()
  publishedAt?: string;

  @Field(() => [BlogFaqInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BlogFaqInput)
  faqs?: BlogFaqInput[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  ctaLabel?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  ctaPath?: string;
}
