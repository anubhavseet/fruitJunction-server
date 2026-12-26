import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum BlogPostStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

registerEnumType(BlogPostStatus, {
  name: 'BlogPostStatus',
  description: 'Publication state of a blog article',
});

@ObjectType({
  description: 'Frequently asked question attached to a blog post',
})
export class BlogFaq {
  @Field()
  q: string;

  @Field()
  a: string;
}

@ObjectType({ description: 'SEO blog article for Fruit Junction Kolkata' })
@Entity('blog_posts')
export class BlogPost {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field({ description: 'Unique URL slug used at /blog/:slug' })
  @Column({ unique: true })
  slug: string;

  @Field({ description: 'Article title (H1)' })
  @Column()
  title: string;

  @Field({ description: 'SEO meta description' })
  @Column({ type: 'text' })
  metaDescription: string;

  @Field({ description: 'Short excerpt displayed on the blog index card' })
  @Column({ type: 'text' })
  excerpt: string;

  @Field({ description: 'Editorial category e.g. Subscriptions, High-Protein' })
  @Column()
  category: string;

  @Field({ description: 'Article body in Markdown format' })
  @Column({ type: 'text' })
  content: string;

  @Field({ nullable: true, description: 'Cover image path or URL' })
  @Column({ nullable: true })
  coverImage?: string;

  @Field({ description: 'Estimated reading time label e.g. 5 min read' })
  @Column({ default: '5 min read' })
  readTime: string;

  @Field(() => BlogPostStatus, { defaultValue: BlogPostStatus.DRAFT })
  @Column({
    type: 'enum',
    enum: BlogPostStatus,
    default: BlogPostStatus.DRAFT,
  })
  status: BlogPostStatus;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  publishedAt?: Date | null;

  @Field(() => [BlogFaq], { nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  faqs?: BlogFaq[] | null;

  @Field({ nullable: true })
  @Column({ nullable: true })
  ctaLabel?: string;

  @Field({ nullable: true })
  @Column({ nullable: true })
  ctaPath?: string;

  @Field(() => Date)
  @CreateDateColumn()
  createdAt: Date;

  @Field(() => Date)
  @UpdateDateColumn()
  updatedAt: Date;
}
