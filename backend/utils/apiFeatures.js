//----------------------------------------------------------- API FEATURES -------------------------------------------------------
class APIFeatures {
  constructor(query, queryString) {
    this.query = query; // Mongoose query object (e.g., Model.find(filter))
    this.queryString = queryString; //req.query
  }

  //---------------------------------------------------------------------- filter() -------------------------------------------------------------------
  filter() {
    const queryObj = { ...this.queryString }; // Create a copy of query parameters so the original req.query is not modified

    const excludedFields = ['page', 'sort', 'limit', 'fields']; // Fields that should not be used for database filtering
    excludedFields.forEach(el => delete queryObj[el]);

    // 1B) Advanced filtering
    let queryStr = JSON.stringify(queryObj); // Convert query object to string to replace operators with MongoDB syntax

    queryStr = queryStr.replace(/\b(gte|gt|lte|lt)\b/g, match => `$${match}`); // Replace comparison operators with MongoDB operators (gte -> $gte, lt -> $lt, etc.)

    this.query = this.query.find(JSON.parse(queryStr)); // Apply the filtered conditions to the MongoDB query
    return this; // Return the current object to allow method chaining
  }

  //---------------------------------------------------------------------- sort() ----------------------------------------------------------------------
  sort() {
    // If sorting is specified in the query string
    if (this.queryString.sort) {
      // Convert comma-separated fields into space-separated format for MongoDB
      const sortBy = this.queryString.sort.split(',').join(' '); //"price,ratingsAverage" → "price ratingsAverage"

      this.query = this.query.sort(sortBy); // Apply sorting to the query
    } else {
      this.query = this.query.sort('-createdAt'); // Default sorting: newest documents first
    }
    return this; // Return the current object to allow method chaining
  }

  //---------------------------------------------------------------------- limitFields() ----------------------------------------------------------------

  // Example:
  // GET /api/v1/tours?fields=name,price,ratingsAverage
  // Response will include only: name, price, ratingsAverage
  // If no fields are specified, all fields are returned except internal ones like __v

  limitFields() {
    if (this.queryString.fields) {
      // If specific fields are requested in the query string
      const fields = this.queryString.fields.split(',').join(' '); // Convert comma-separated fields into space-separated format for MongoDB

      this.query = this.query.select(fields); // Select only the requested fields
    } else {
      this.query = this.query.select('-__v'); // By default, exclude the internal version field
    }

    return this; // Return the current object to allow method chaining
  }

  //---------------------------------------------------------------------- paginate() ----------------------------------------------------------------------

  paginate() {
    const page = this.queryString.page * 1 || 1; // Get page number from query string (default to 1 if not provided)
    const limit = this.queryString.limit * 1 || 100; // Get limit from query string (default to 100 if not provided)

    const skip = (page - 1) * limit; // Calculate how many documents to skip

    this.query = this.query.skip(skip).limit(limit); // Apply pagination to the MongoDB query

    return this; // Return the current object to allow method chaining
  }
}
module.exports = APIFeatures;
