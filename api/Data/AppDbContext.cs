using JobTracker.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace JobTracker.Api.Data;

// DbContext = the EF Core "session" with the database.
// Each DbSet<T> becomes a table; OnModelCreating customises how properties map to columns.
public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<User> Users => Set<User>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // SQLite stores DateTime as text without its UTC marker, so when reading we tag
        // the value as UTC again. Otherwise JSON would omit the "Z" and clients may read local time.
        var utcConverter = new ValueConverter<DateTime, DateTime>(
            v => v,
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("Users");
            entity.HasKey(u => u.Id);

            entity.Property(u => u.ExternalId).HasMaxLength(100).IsRequired();
            entity.Property(u => u.Email).HasMaxLength(320);
            entity.Property(u => u.DisplayName).HasMaxLength(200);
            entity.Property(u => u.CreatedAt).HasConversion(utcConverter);

            // Unique: one row per signed-in person. This is also what makes two simultaneous
            // first requests safe: the database refuses the second insert (see UserProvisioner).
            entity.HasIndex(u => u.ExternalId).IsUnique();
        });

        modelBuilder.Entity<Job>(entity =>
        {
            entity.ToTable("Jobs");
            entity.HasKey(j => j.Id);

            entity.Property(j => j.Company).HasMaxLength(100).IsRequired();
            entity.Property(j => j.Role).HasMaxLength(100).IsRequired();
            entity.Property(j => j.Notes).HasMaxLength(2000);

            // Store the enum as readable text ("Applied") instead of a number (0).
            entity.Property(j => j.Status).HasConversion<string>().HasMaxLength(20);

            entity.Property(j => j.CreatedAt).HasConversion(utcConverter);
            entity.Property(j => j.UpdatedAt).HasConversion(utcConverter);

            entity.HasIndex(j => j.AppliedOn);

            // Required foreign key: every job belongs to exactly one user.
            // Deleting a user deletes their jobs (cascade).
            entity.HasOne<User>()
                  .WithMany()
                  .HasForeignKey(j => j.UserId)
                  .IsRequired()
                  .OnDelete(DeleteBehavior.Cascade);

            // Every query filters on UserId, so index it.
            entity.HasIndex(j => j.UserId);
        });
    }
}
