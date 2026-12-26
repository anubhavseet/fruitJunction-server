import { Field, ID, InputType, PartialType } from '@nestjs/graphql';
import { IsUUID } from 'class-validator';
import { CreateBlogPostInput } from './create-blog-post.input';

@InputType({ description: 'Input payload to update an existing blog article' })
export class UpdateBlogPostInput extends PartialType(CreateBlogPostInput) {
  @Field(() => ID)
  @IsUUID()
  id: string;
}
